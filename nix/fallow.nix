{ wrapSandboxed, stdenvNoCC, runCommand, fetchurl }:
let
  asset = {
    x86_64-linux = {
      name = "linux-x64-musl";
      hash = "sha256-+nq/AJty8EJyNIwJnWNE2olMqyUgu2EwH9WhZRO/zC4=";
    };
    aarch64-linux = {
      name = "linux-arm64-musl";
      hash = "sha256-0RS9u4eOF8sCdMFms0ah1CWJtTetXrWNyduLzY1Z/Sw=";
    };
  }.${stdenvNoCC.hostPlatform.system};
  release = fetchurl {
    url = "https://github.com/fallow-rs/fallow/releases/download/v3.59.1/fallow-${asset.name}";
    inherit (asset) hash;
  };
  binary = runCommand "fallow-3.59.1" {
    meta = {
      mainProgram = "fallow";
      platforms = [ "x86_64-linux" "aarch64-linux" ];
    };
  } "install -Dm755 ${release} $out/bin/fallow";
in
wrapSandboxed {
  name = "fallow";
  binary = "${binary}/bin/fallow";
  cwdRequired = true;
  passEnv = [ "SANDBOX_WRAPPER_DEBUG" ];
}
