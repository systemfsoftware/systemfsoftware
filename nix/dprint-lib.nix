{ self }:
rec {
  dprintPlugins = pkgs: {
    "https://plugins.dprint.dev/typescript-0.96.1.wasm" = pkgs.fetchurl {
      url = "https://plugins.dprint.dev/typescript-0.96.1.wasm";
      hash = "sha256-nFIkTeLCWjOt3H3az/REMjSi3EtdPzQTEmLR4N81AHw=";
    };
    "https://plugins.dprint.dev/json-0.19.3.wasm" = pkgs.fetchurl {
      url = "https://plugins.dprint.dev/json-0.19.3.wasm";
      hash = "sha256-6JtfO11zcS8bHKAXvOnN9n3jCn0NukeAeAng0mKwH7k=";
    };
    "https://plugins.dprint.dev/markdown-0.17.8.wasm" = pkgs.fetchurl {
      url = "https://plugins.dprint.dev/markdown-0.17.8.wasm";
      hash = "sha256-PIEN9UnYC8doJpdzS7M6QEHQNQtj7WwXAgvewPsTjqs=";
    };
    "https://plugins.dprint.dev/toml-0.6.2.wasm" = pkgs.fetchurl {
      url = "https://plugins.dprint.dev/toml-0.6.2.wasm";
      hash = "sha256-oEUfrvYkRgTsi/4Ea/wpOv9iUn0JMgz69TNw8RjAO80=";
    };
    "https://plugins.dprint.dev/g-plane/pretty_yaml-v0.5.0.wasm" = pkgs.fetchurl {
      url = "https://plugins.dprint.dev/g-plane/pretty_yaml-v0.5.0.wasm";
      hash = "sha256-6ua021G7ZW7Ciwy/OHXTA1Joj9PGEx3SZGtvaA//gzo=";
    };
  };

  mkDprint = { pkgs, config }:
    let
      inherit (pkgs) lib;
      pins = dprintPlugins pkgs;
      configJson = builtins.fromJSON (builtins.readFile config);
      declaredUrls = map
        (plugin:
          if builtins.isString plugin
          then plugin
          else plugin.url or (throw "mkDprint: ${toString config} has a plugin entry with no url"))
        (configJson.plugins or (throw "mkDprint: ${toString config} names no plugins"));
      missingPins = builtins.filter (url: !(pins ? ${url})) declaredUrls;
      unusedPins = builtins.filter (url: !(builtins.elem url declaredUrls)) (builtins.attrNames pins);
      pluginFiles = map (url: pins.${url}) declaredUrls;
      dprint = self.packages.${pkgs.stdenv.hostPlatform.system}.dprint;
    in
    assert lib.assertMsg (missingPins == [ ])
      "mkDprint: ${toString config} names plugins with no pinned hash: ${lib.concatStringsSep ", " missingPins}; add them to lib.dprintPlugins in systemfsoftware's flake";
    assert lib.assertMsg (unusedPins == [ ])
      "mkDprint: ${toString config} does not use pinned plugins: ${lib.concatStringsSep ", " unusedPins}; drop them from lib.dprintPlugins or name them in ${toString config}";
    pkgs.writeShellScriptBin "dprint" ''
      if [ "$#" -eq 0 ]; then exec ${dprint}/bin/dprint; fi
      exec ${dprint}/bin/dprint "$1" --plugins ${lib.escapeShellArgs pluginFiles} --config-discovery=true "''${@:2}"
    '';
}
