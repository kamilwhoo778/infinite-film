#!/bin/bash
# Builds the unsigned PadTorrent IPA. Needs Xcode 26 (iOS 26 SDK), Go 1.24 and network access for VLCKit.
set -euo pipefail
cd "$(dirname "$0")/.."
project_root="$PWD"
mkdir -p obj
export IPAD_SDK="$(xcrun --sdk iphoneos --show-sdk-path)"
export PRISM_CLANG="$(xcrun --sdk iphoneos --find clang)"
export IPHONEOS_DEPLOYMENT_TARGET=18.0
echo "== $(xcodebuild -version | tr '\n' ' ')"
echo "== iPhoneOS SDK $(xcrun --sdk iphoneos --show-sdk-version)"
echo "== $(go version)"

echo "== VLCKit"
python3 iPadTorrent/fetch_vlckit.py obj/vlckit
vlc_dir="$project_root/obj/vlckit"
read -r -a vlc_link < "$vlc_dir/linkflags.txt" || true
vlc_kind="$(cat "$vlc_dir/kind.txt")"
rm -rf obj/Frameworks
extra_link=()
if [ "$vlc_kind" = "dynamic" ]; then
  mkdir -p obj/Frameworks
  cp -R "$vlc_dir/MobileVLCKit.framework" obj/Frameworks/
  extra_link+=(-Xlinker -rpath -Xlinker @executable_path/Frameworks)
fi
echo "VLCKit $(cat "$vlc_dir/version.txt") ($vlc_kind)"

echo "== Go engine"
(
 cd iPadTorrent/Engine
 GOOS=ios GOARCH=arm64 CGO_ENABLED=1 CC="$project_root/iPadTorrent/clang-ios" \
 go build -buildvcs=false -tags 'nosqlite disable_libutp' -trimpath -buildmode=c-archive -o "$project_root/obj/libPadTorrent.a" .
)
xcrun ranlib obj/libPadTorrent.a

echo "== App"
xcrun --sdk iphoneos swiftc -sdk "$IPAD_SDK" -target arm64-apple-ios18.0 -O -wmo \
 -parse-as-library -module-name PadTorrent -import-objc-header iPadTorrent/Bridge.h \
 -F "$vlc_dir" -framework MobileVLCKit "${vlc_link[@]}" ${extra_link[@]+"${extra_link[@]}"} \
 -Xlinker -ObjC -Xlinker -no_adhoc_codesign -Xlinker -dead_strip \
 -lresolv -framework Security -framework SystemConfiguration -framework BackgroundTasks \
 -framework AVFoundation -framework UserNotifications \
 iPadTorrent/PadTorrent.swift iPadTorrent/Browser.swift iPadTorrent/VideoPlayer.swift \
 iPadTorrent/FileSelection.swift iPadTorrent/Background.swift \
 iPadTorrent/Subtitles.swift iPadTorrent/LiveTransfer.swift iPadTorrent/Activity/TransferActivity.swift \
 obj/libPadTorrent.a -o obj/PadTorrent

echo "== Live Activity extension"
xcrun --sdk iphoneos swiftc -sdk "$IPAD_SDK" -target arm64-apple-ios18.0 -O \
 -parse-as-library -module-name PadTorrentActivity -application-extension \
 -Xlinker -no_adhoc_codesign -Xlinker -rpath -Xlinker @executable_path/../../Frameworks \
 iPadTorrent/Activity/TransferActivity.swift iPadTorrent/Activity/ActivityWidget.swift -o obj/PadTorrentActivity

echo "== Package"
python3 iPadTorrent/Info.py
ls -la PadTorrent-*.ipa
