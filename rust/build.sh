#!/bin/sh
# Dựng lõi Rust rồi chép vào src/rust/core.wasm. File .wasm được đưa lên repo nên đội khác không cần cài Rust.
#   rustup target add wasm32-unknown-unknown   (một lần)
#   sh rust/build.sh
set -e
cd "$(dirname "$0")"
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/tho_lan_core.wasm ../src/rust/core.wasm
ls -l ../src/rust/core.wasm
