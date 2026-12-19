#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p out/lan-test
java -m jdk.compiler/com.sun.tools.javac.Main -d out/lan-test android/LanRoom.java test/LanRoomTest.java
java -cp out/lan-test game.ashline.ridge.LanRoomTest
