#!/bin/sh
# Dựng hai file wasm rồi chép vào src/rust. Các file này được đưa lên repo nên đội khác không cần cài Rust.
#   rustup target add wasm32-unknown-unknown   (một lần)
#   sh rust/build.sh
set -e
cd "$(dirname "$0")"
built=target/wasm32-unknown-unknown/release
cargo build --release --target wasm32-unknown-unknown
cp $built/tho_lan_core.wasm ../src/rust/core.wasm
# Vật lý chạy ở cả bản three.js nên không dùng SIMD, máy cũ cũng mở được
RUSTFLAGS="-C target-feature=-simd128" cargo build --release --target wasm32-unknown-unknown -p tho-lan-physics
cp $built/tho_lan_physics.wasm ../src/rust/physics.wasm
ls -l ../src/rust/*.wasm
