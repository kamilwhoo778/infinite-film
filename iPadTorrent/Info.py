from pathlib import Path
import plistlib, zipfile, shutil

VERSION = "0.5.0"
BUILD = "5"
BUNDLE = "local.kamil.padtorrent"

root = Path("obj/torrent-package")
if root.exists():
    shutil.rmtree(root)
app = root / "Payload/PadTorrent.app"
app.mkdir(parents=True)
shutil.copy2("obj/PadTorrent", app / "PadTorrent")
frameworks = Path("obj/Frameworks")
if frameworks.exists():
    shutil.copytree(frameworks, app / "Frameworks", symlinks=True)
info = dict(
    CFBundleExecutable='PadTorrent',
    CFBundlePackageType='APPL',
    CFBundleInfoDictionaryVersion='6.0',
    CFBundleIdentifier=BUNDLE,
    CFBundleName='PadTorrent',
    CFBundleDisplayName='PadTorrent',
    CFBundleShortVersionString=VERSION,
    CFBundleVersion=BUILD,
    CFBundleDevelopmentRegion='en',
    CFBundleLocalizations=['en', 'sk', 'cs'],
    CFBundleSupportedPlatforms=['iPhoneOS'],
    MinimumOSVersion='18.0',
    UIDeviceFamily=[1,2],
    UIRequiredDeviceCapabilities=['arm64'],
    LSRequiresIPhoneOS=True,
    UIFileSharingEnabled=True,
    LSSupportsOpeningDocumentsInPlace=True,
    NSLocalNetworkUsageDescription='PadTorrent can discover and connect to BitTorrent peers on your local network.',
    UILaunchScreen={},
    NSAppTransportSecurity={'NSAllowsArbitraryLoadsInWebContent': True, 'NSAllowsLocalNetworking': True},
    UIApplicationSceneManifest={'UIApplicationSupportsMultipleScenes': False, 'UISceneConfigurations': {}},
    # Background transfers: silent audio keep-alive and the iPadOS 26 continued processing task.
    UIBackgroundModes=['audio', 'processing'],
    BGTaskSchedulerPermittedIdentifiers=[BUNDLE + '.transfers'],
    CFBundleURLTypes=[{"CFBundleURLName":BUNDLE + ".magnet","CFBundleURLSchemes":["magnet", "padtorrent"]}],
    CFBundleDocumentTypes=[{
        'CFBundleTypeName':'BitTorrent file',
        'CFBundleTypeRole':'Viewer',
        'LSHandlerRank':'Alternate',
        'LSItemContentTypes':['org.bittorrent.torrent'],
    }, {
        'CFBundleTypeName':'Video',
        'CFBundleTypeRole':'Viewer',
        'LSHandlerRank':'Alternate',
        'LSItemContentTypes':['public.movie', 'public.audiovisual-content', 'org.matroska.mkv', 'public.avi'],
    }],
    UTImportedTypeDeclarations=[{
        'UTTypeIdentifier':'org.bittorrent.torrent',
        'UTTypeDescription':'BitTorrent file',
        'UTTypeConformsTo':['public.data'],
        'UTTypeTagSpecification':{'public.filename-extension':['torrent'],'public.mime-type':['application/x-bittorrent']},
    }, {
        'UTTypeIdentifier':'org.matroska.mkv',
        'UTTypeDescription':'Matroska video',
        'UTTypeConformsTo':['public.movie'],
        'UTTypeTagSpecification':{'public.filename-extension':['mkv'],'public.mime-type':['video/x-matroska']},
    }],
    UISupportedInterfaceOrientations=['UIInterfaceOrientationPortrait','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight'],
    **{'UISupportedInterfaceOrientations~ipad': ['UIInterfaceOrientationPortrait','UIInterfaceOrientationPortraitUpsideDown','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight']},
)
for icon in Path('iPadTorrent/Icons').glob('*.png'):
    shutil.copy2(icon,app/icon.name)
info['CFBundleIcons']={'CFBundlePrimaryIcon':{'CFBundleIconFiles':['Icon60'],'UIPrerenderedIcon':True}}
info['CFBundleIcons~ipad']={'CFBundlePrimaryIcon':{'CFBundleIconFiles':['Icon76','Icon83.5'],'UIPrerenderedIcon':True}}
notices = Path("iPadTorrent/THIRD-PARTY-NOTICES.txt").read_text(errors="replace")
vlc_license = Path("obj/vlckit/COPYING.txt")
vlc_version = Path("obj/vlckit/version.txt")
if vlc_license.exists():
    version = vlc_version.read_text().strip() if vlc_version.exists() else ""
    notices += f"\n\nMobileVLCKit {version} (VideoLAN) · LGPL-2.1-or-later\n\n" + vlc_license.read_text(errors="replace")
(app / "THIRD-PARTY-NOTICES.txt").write_text(notices)

from strings import TRANSLATIONS
def localize(target):
    for position, language in enumerate(['sk', 'cs']):
        folder = target / f'{language}.lproj'
        folder.mkdir(exist_ok=True)
        table = {key: values[position] for key, values in TRANSLATIONS.items()}
        (folder / 'Localizable.strings').write_bytes(plistlib.dumps(table, fmt=plistlib.FMT_BINARY))
    (target / 'en.lproj').mkdir(exist_ok=True)
    (target / 'en.lproj/Localizable.strings').write_bytes(plistlib.dumps({key: key for key in TRANSLATIONS}, fmt=plistlib.FMT_BINARY))
localize(app)
shutil.copytree("obj/Metadata.appintents", app / "Metadata.appintents")

def archive(filename):
    with zipfile.ZipFile(filename, "w", zipfile.ZIP_DEFLATED) as z:
        for item in sorted(app.rglob("*")):
            if item.is_symlink():
                info_entry = zipfile.ZipInfo(str(item.relative_to(root)))
                info_entry.external_attr = 0o120777 << 16
                z.writestr(info_entry, str(item.readlink()))
            elif item.is_file():
                z.write(item, item.relative_to(root))

info["NSSupportsLiveActivities"] = False
(app / "Info.plist").write_bytes(plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
archive(f"PadTorrent-{VERSION}-no-activity-unsigned.ipa")

widget = app / "PlugIns/PadTorrentActivity.appex"
widget.mkdir(parents=True)
shutil.copy2("obj/PadTorrentActivity", widget / "PadTorrentActivity")
extension = {
    key: info[key] for key in ["CFBundleInfoDictionaryVersion", "CFBundleSupportedPlatforms",
                              "CFBundleVersion", "CFBundleShortVersionString", "MinimumOSVersion", "UIDeviceFamily"]
}
extension.update(
    CFBundleExecutable="PadTorrentActivity",
    CFBundlePackageType="XPC!",
    CFBundleIdentifier=info["CFBundleIdentifier"] + ".activity",
    CFBundleDisplayName="PadTorrent",
    CFBundleName="PadTorrentActivity",
    NSExtension={"NSExtensionPointIdentifier": "com.apple.widgetkit-extension"},
)
(widget / "Info.plist").write_bytes(plistlib.dumps(extension, fmt=plistlib.FMT_BINARY))
localize(widget)
info["NSSupportsLiveActivities"] = True
(app / "Info.plist").write_bytes(plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
archive(f"PadTorrent-{VERSION}-unsigned.ipa")

# Second copy with entitlements in the signature, for signing with a paid developer account
# that has the App Group and iCloud key-value storage enabled.
import subprocess
Path("obj/app.entitlements").write_bytes(plistlib.dumps({
    "com.apple.security.application-groups": ["group." + BUNDLE],
    "com.apple.developer.ubiquity-kvstore-identifier": "$(TeamIdentifierPrefix)" + BUNDLE,
}))
Path("obj/widget.entitlements").write_bytes(plistlib.dumps({"com.apple.security.application-groups": ["group." + BUNDLE]}))
subprocess.run(["codesign", "-f", "-s", "-", str(app / "Frameworks/MobileVLCKit.framework")], check=True)
subprocess.run(["codesign", "-f", "-s", "-", "--entitlements", "obj/widget.entitlements", str(widget)], check=True)
subprocess.run(["codesign", "-f", "-s", "-", "--entitlements", "obj/app.entitlements", str(app)], check=True)
archive(f"PadTorrent-{VERSION}-paid-account.ipa")
