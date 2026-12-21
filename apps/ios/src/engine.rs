use std::{net::SocketAddrV4, path::Path, time::Duration};

use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use tokio::{fs, sync::oneshot, time::timeout};
use transfer_core::{
    ConflictPolicy, EngineConfig, TransferControl,
    identity::{DeviceIdentity, parse_fingerprint_hex},
    protocol::{ControlMessage, read_frame, write_frame},
    store::TransferStore,
    transfer::{recv_batch_after_offer_controlled, send_batch_quic},
    transport::{bind_client, bind_server},
};

use super::{Events, Request};

pub(super) async fn run(
    request: Request,
    answer: oneshot::Receiver<bool>,
    events: &Events,
) -> Result<Value> {
    let config = EngineConfig {
        conflict_policy: ConflictPolicy::KeepBoth,
        ..EngineConfig::default()
    };
    let control = TransferControl::new();
    let progress = Some(events.progress.clone());

    let summary = match request {
        Request::Send {
            address,
            fingerprint,
            paths,
            id,
        } => {
            let addr: SocketAddrV4 = address
                .trim()
                .parse()
                .context("Enter an IPv4 address and port")?;
            ensure!(
                addr.port() != 0 && !paths.is_empty(),
                "Choose files and a valid port"
            );
            let hex = fingerprint.trim();
            let pin = if hex.is_empty() {
                None
            } else {
                ensure!(hex.is_ascii(), "Use a 64-character hexadecimal fingerprint");
                Some(parse_fingerprint_hex(hex)?)
            };
            let ep = bind_client(pin)?;
            events.state.send_replace(json!({"phase":"connecting"}));
            let conn = timeout(Duration::from_secs(12), ep.connect(addr.into(), "lanxfer")?)
                .await
                .context("Check Wi-Fi, local network permission and the receiver address")??;
            let result =
                send_batch_quic(&conn, &id, &paths, "iPhone", &config, &control, progress).await?;
            // Give the peer time to consume BatchComplete before dropping the endpoint.
            let _ = timeout(Duration::from_secs(2), conn.closed()).await;
            result
        }
        Request::Receive {
            staging,
            destination,
        } => {
            let id = DeviceIdentity::generate("lanxfer-ios")?;
            let ep = bind_server("0.0.0.0:0".parse()?, &id)?;
            events.state.send_replace(json!({
                "phase":"listening", "port":ep.local_addr()?.port(), "fingerprint":id.fingerprint_hex()
            }));
            let conn = ep.accept().await.context("Listener closed")?.await?;
            let (mut send, mut recv) = conn.accept_bi().await?;
            let ControlMessage::BatchOffer {
                transfer_id,
                sender_name,
                total_entries,
                total_files,
                total_dirs,
                total_bytes,
                chunk_size,
            } = read_frame(&mut recv).await?
            else {
                anyhow::bail!("Expected a LanXfer file offer");
            };
            ensure!(
                (4096..=8 * 1024 * 1024).contains(&chunk_size),
                "Unsupported chunk size"
            );
            ensure!(total_entries <= config.max_total_entries, "Too many items");
            events.state.send_replace(json!({
                "phase":"approval", "peer":conn.remote_address().to_string(),
                "files":total_files, "bytes":total_bytes
            }));
            let accepted = tokio::select! {
                result = answer => result.unwrap_or(false),
                _ = conn.closed() => anyhow::bail!("Sender disconnected. Ask them to try again."),
            };
            if !accepted {
                write_frame(
                    &mut send,
                    &ControlMessage::Decline {
                        transfer_id,
                        reason: "declined on iPhone".into(),
                    },
                )
                .await?;
                send.finish()?;
                let _ = timeout(Duration::from_secs(1), send.stopped()).await;
                return Ok(json!({"phase":"rejected"}));
            }
            events.state.send_replace(json!({"phase":"preparing"}));
            // Each offer gets a private, empty directory. Publish it to Files only
            // after the engine has verified the whole batch.
            fs::create_dir(&staging).await?;
            let store = TransferStore::open(Path::new(":memory:"))?;
            let result = recv_batch_after_offer_controlled(
                &mut send,
                &mut recv,
                transfer_id,
                total_entries,
                total_files,
                total_dirs,
                total_bytes,
                chunk_size,
                &staging,
                &store,
                &config,
                &sender_name,
                &control,
                progress,
            )
            .await?;
            ensure!(result.files_completed == total_files, "Incomplete batch");
            ensure!(!destination.exists(), "Destination already exists");
            fs::rename(staging, destination).await?;
            result
        }
    };
    Ok(json!({"phase":"success", "files":summary.files_completed, "bytes":summary.bytes_total}))
}
