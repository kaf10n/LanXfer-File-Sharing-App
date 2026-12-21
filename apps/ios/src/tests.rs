#![allow(clippy::unwrap_used)]

use super::*;
use std::{
    fs, thread,
    time::{Duration, Instant},
};

fn wait(session: &Session, phase: &str) -> Value {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        let state = session.state.borrow().clone();
        if state["phase"] == phase {
            return state;
        }
        assert!(
            Instant::now() < deadline && state["phase"] != "failed",
            "waiting for {phase}, got {state}"
        );
        thread::sleep(Duration::from_millis(15));
    }
}

fn exchange(approve: bool) {
    let root = std::env::temp_dir().join(format!("iphone-{}-{approve}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let input = root.join("sample.txt");
    fs::write(&input, "hello from LanXfer").unwrap();
    let staging = root.join("pending");
    let destination = root.join("received");
    let mut receiver = start(Request::Receive {
        staging: staging.clone(),
        destination: destination.clone(),
    })
    .unwrap();
    let info = wait(&receiver, "listening");
    let sender = start(Request::Send {
        address: format!("127.0.0.1:{}", info["port"]),
        fingerprint: info["fingerprint"].as_str().unwrap().to_owned(),
        paths: vec![input],
        id: "test".into(),
    })
    .unwrap();
    let offer = wait(&receiver, "approval");
    assert_eq!(offer["files"], 1);
    assert!(!staging.exists() && !destination.exists());
    lx_answer(&mut receiver, approve);
    if approve {
        wait(&receiver, "success");
        wait(&sender, "success");
        assert_eq!(
            fs::read_to_string(destination.join("sample.txt")).unwrap(),
            "hello from LanXfer"
        );
    } else {
        wait(&receiver, "rejected");
        wait(&sender, "failed");
        assert!(!destination.exists());
    }
    assert!(!staging.exists());
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn approved_transfer() {
    exchange(true);
}

#[test]
fn decline_writes_nothing() {
    exchange(false);
}

#[test]
fn cancel_waiting_listener_through_ffi() {
    let input = c"{\"action\":\"receive\",\"staging\":\"pending\",\"destination\":\"received\"}";
    unsafe {
        let handle = lx_start(input.as_ptr());
        assert!(!handle.is_null());
        wait(&*handle, "listening");
        lx_cancel(&mut *handle);
        wait(&*handle, "cancelled");
        let text = lx_poll(&*handle);
        assert_eq!(
            CStr::from_ptr(text).to_str().unwrap(),
            r#"{"phase":"cancelled"}"#
        );
        lx_free_string(text);
        lx_destroy(handle);
    }
}
