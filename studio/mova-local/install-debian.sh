#!/bin/sh
# Run only INSIDE a Debian 12/13 ARM64 proot container, not the native Termux shell.
set -eu
apt-get update
apt-get install -y --no-install-recommends python3 python3-venv python3-dev build-essential cmake ninja-build pkg-config libopenblas-dev libsndfile1 ffmpeg git curl ca-certificates
python3 -m venv "$HOME/.venvs/nextupdate-mova"
. "$HOME/.venvs/nextupdate-mova/bin/activate"
python -m pip install --upgrade pip setuptools wheel
# Limit build parallelism on mobile; ARM64 wheels may not be available for every dependency.
export CMAKE_BUILD_PARALLEL_LEVEL=2
export CMAKE_ARGS="-DGGML_NATIVE=OFF -DGGML_BLAS=ON -DGGML_BLAS_VENDOR=OpenBLAS"
python -m pip install "mova-tts==0.2.4"
printf '\nInstallation completed. Accept NeuCodec terms in Hugging Face and run hf auth login.\n'
