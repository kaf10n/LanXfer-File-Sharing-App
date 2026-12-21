//! One foreground transfer per handle. Only the Swift main actor owns the handle.
//! Network I/O and disk access run on a worker, independently of UI polling.
mod engine;

use std::ffi::{CStr, CString, c_char};
use std::path::PathBuf;

use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::{mpsc, oneshot, watch};
use transfer_core::ProgressSnapshot;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "lowercase")]
enum Request {
    Send {
        address: String,
        fingerprint: String,
        paths: Vec<PathBuf>,
        id: String,
    },
    Receive {
        staging: PathBuf,
        destination: PathBuf,
    },
}

pub struct Session {
    state: watch::Receiver<Value>,
    approval: Option<oneshot::Sender<bool>>,
    cancel: Option<oneshot::Sender<()>>,
}

struct Events {
    state: watch::Sender<Value>,
    progress: mpsc::Sender<ProgressSnapshot>,
}

fn start(request: Request) -> std::io::Result<Session> {
    let (state, receiver) = watch::channel(json!({"phase":"starting"}));
    let (approval, answer) = oneshot::channel();
    let (cancel, cancelled) = oneshot::channel();
    std::thread::Builder::new()
        .name("lanxfer".into())
        .spawn(move || {
            // A failed worker discards its runtime and both one-shot receivers.
            // Only the final status is sent back to the UI after a panic.
            let worker = || -> anyhow::Result<Value> {
                let rt = tokio::runtime::Builder::new_multi_thread()
                    .worker_threads(2)
                    .enable_all()
                    .build()?;
                rt.block_on(async {
                    let mut cancelled = cancelled;
                    let (progress, mut updates) = mpsc::channel(16);
                    let events = Events {
                        state: state.clone(),
                        progress,
                    };
                    let task = engine::run(request, answer, &events);
                    tokio::pin!(task);
                    loop {
                        tokio::select! {
                            result = &mut task => return result,
                            _ = &mut cancelled => return Ok(json!({"phase":"cancelled"})),
                            Some(p) = updates.recv() => {
                                state.send_replace(json!({
                                    "phase":p.state.as_str(), "file":p.current_file,
                                    "bytes":p.bytes_total, "done":p.bytes_done
                                }));
                            }
                        }
                    }
                })
            };
            let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(worker));
            let result = match outcome {
                Ok(Ok(value)) => value,
                Ok(Err(error)) => json!({"phase":"failed", "error":format!("{error:#}")}),
                Err(_) => json!({"phase":"failed", "error":"Transfer worker stopped."}),
            };
            state.send_replace(result);
        })?;
    Ok(Session {
        state: receiver,
        approval: Some(approval),
        cancel: Some(cancel),
    })
}

/// # Safety
/// Pass a valid NUL-terminated UTF-8 request. Swift owns the returned handle
/// and serializes access until exactly one call to lx_destroy.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lx_start(input: *const c_char) -> *mut Session {
    if input.is_null() {
        return std::ptr::null_mut();
    }
    let data = unsafe { CStr::from_ptr(input) };
    serde_json::from_slice(data.to_bytes())
        .ok()
        .and_then(|r| start(r).ok())
        .map_or(std::ptr::null_mut(), |s| Box::into_raw(Box::new(s)))
}

/// # Safety
/// Pass a live session. Release the result with lx_free_string.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lx_poll(session: &Session) -> *mut c_char {
    CString::new(session.state.borrow().to_string()).map_or(std::ptr::null_mut(), CString::into_raw)
}

#[unsafe(no_mangle)]
pub extern "C" fn lx_answer(session: &mut Session, accept: bool) {
    if let Some(tx) = session.approval.take() {
        let _ = tx.send(accept);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn lx_cancel(session: &mut Session) {
    if let Some(tx) = session.cancel.take() {
        let _ = tx.send(());
    }
}

/// # Safety
/// Pass only the unfreed result of lx_poll.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lx_free_string(text: *mut c_char) {
    unsafe {
        drop(CString::from_raw(text));
    }
}

/// # Safety
/// Pass only a live, exclusively owned handle. Dropping it signals cancellation.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn lx_destroy(session: *mut Session) {
    unsafe {
        drop(Box::from_raw(session));
    }
}

#[cfg(test)]
mod tests;
