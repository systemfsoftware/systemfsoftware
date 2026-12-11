# BendTT, the kernel `bend --verdict` re-checks every proof with. bend builds it from its own bendtt.lean with Lean
# 4.34.0 exactly; this derivation does the same build, so the kernel is pinned here rather than fetched into $HOME.
{ lib, stdenv, fetchurl, zstd, autoPatchelfHook, zlib, makeWrapper, symlinkJoin, bend }:

let
  leanVersion = "4.34.0";

  lean = stdenv.mkDerivation {
    pname = "lean4-bin";
    version = leanVersion;
    src = fetchurl {
      url = "https://github.com/leanprover/lean4/releases/download/v${leanVersion}/lean-${leanVersion}-linux.tar.zst";
      sha256 = "caaa98356098c85dc0fcbbd28e1ec66f39eb6551829972b752ff20e1286b646b";
    };
    nativeBuildInputs = [ zstd autoPatchelfHook ];
    buildInputs = [ stdenv.cc.cc.lib zlib ];
    autoPatchelfIgnoreMissingDeps = true;
    dontStrip = true;
    unpackPhase = ''
      tar --zstd -xf $src
    '';
    installPhase = ''
      mkdir -p $out
      cp -r lean-${leanVersion}-linux/. $out/
    '';
  };

  kernel = stdenv.mkDerivation {
    pname = "bendtt";
    version = bend.version;
    dontUnpack = true;
    nativeBuildInputs = [ lean autoPatchelfHook ];
    buildPhase = ''
      cp ${bend}/libexec/bend/bend2/bendtt.lean bendtt.lean
      lean --version | grep -q '^Lean (version ${leanVersion},'
      lean -c bendtt.c bendtt.lean
      leanc -O3 -DNDEBUG bendtt.c -o bendtt
    '';
    installPhase = ''
      install -Dm755 bendtt $out/bin/bendtt
    '';
  };
in
symlinkJoin {
  name = "bend-with-bendtt-${bend.version}";
  paths = [ bend ];
  nativeBuildInputs = [ makeWrapper ];
  passthru = { inherit kernel lean; inherit (bend) version; };
  meta.mainProgram = "bend";
  postBuild = ''
    wrapProgram $out/bin/bend --set BENDTT ${kernel}/bin/bendtt
  '';
}
