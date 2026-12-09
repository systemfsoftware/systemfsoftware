{
  description = "systemfsoftware toolchain — the formatter, runtimes and gritlint the check chain shells out to";

  nixConfig = {
    extra-substituters = "https://nix.systemfsoftware.com";
    extra-trusted-public-keys = "nix-cache-1:wXA8I4DayNW9q6enUyQA/P/nT38pGSTLt374t3gsn7M=";
  };

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    # comment-checker's own flake builds the binary from source and pushes it to
    # nix.systemfsoftware.com. Its nixpkgs stays its own so the derivation is
    # the one it pushed, substituted rather than compiled here.
    comment-checker.url = "github:systemfsoftware/comment-checker";
    # gritlint's own repository builds and gates the binary, and its rule
    # packs are compiled into it; this flake re-exports both variants.
    gritlint.url = "github:systemfsoftware/gritlint";
    pnpm-release-management = {
      url = "github:systemfsoftware/pnpm-release-management/3da32f4fa6f01af0a9a0cdab5cc8eb5d134b2de3";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # Stryker ships only as this flake package (bin/stryker and its plugins in one
    # lib/node_modules tree); its npm release has no bin. The mutation scripts run
    # the CLI from it.
    stryker-js-effect = {
      url = "github:systemfsoftware/stryker-js-effect";
      inputs.nixpkgs.follows = "nixpkgs";
      inputs.comment-checker.follows = "comment-checker";
      inputs.gritlint.follows = "gritlint";
      inputs.pnpm-release-management.follows = "pnpm-release-management";
    };
    bend = {
      url = "github:systemfsoftware/bend/8d6d761f424c570dcd7969855303f3817fe91749";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, comment-checker, gritlint, pnpm-release-management, stryker-js-effect, bend, rust-overlay }:
    let
      lib = nixpkgs.lib;
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn:
        lib.genAttrs (lib.unique (systems ++ [ "x86_64-windows" ])) (system:
          if builtins.elem system systems
          then fn (import nixpkgs { inherit system; })
          else throw "systemfsoftware's flake builds on ${lib.concatStringsSep ", " systems}; ${system} is not one of them");

      workspaceOf = pkgs:
        pnpm-release-management.lib.mkPnpmWorkspacePackages {
          inherit pkgs;
          src = self;
          pname = "systemfsoftware";
          pnpm = pkgs.pnpm_12;
        };

      rustToolchainFor = pkgs:
        (pkgs.extend rust-overlay.overlays.default).rust-bin.fromRustupToolchainFile ./rust-toolchain.toml;

      rustPlatformFor = pkgs:
        let
          rustPkgs = pkgs.extend rust-overlay.overlays.default;
          toolchain = rustPkgs.rust-bin.fromRustupToolchainFile ./rust-toolchain.toml;
        in rustPkgs.makeRustPlatform { cargo = toolchain; rustc = toolchain; };

      boaCellGateFor = pkgs:
        (rustPlatformFor pkgs).buildRustPackage {
          pname = "boa-cell-gate";
          version = "0.1.0";
          src = self;
          cargoLock.lockFile = ./Cargo.lock;
          cargoBuildFlags = [ "-p" "boa_cell_gate" ];
          cargoTestFlags = [ "-p" "boa_cell_gate" ];
          buildType = "debug";
          doCheck = true;
        };
    in
    {
      packages = forEachSystem (pkgs:
        let
          dprint = pkgs.callPackage ./nix/dprint.nix { };
          unwrapped = comment-checker.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker-unwrapped;
          sandboxed = comment-checker.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker;
          workspace = workspaceOf pkgs;
          stryker = stryker-js-effect.packages.${pkgs.stdenv.hostPlatform.system}.stryker;
          denoTool = import ./nix/deno-tool.nix { inherit (pkgs) lib writeShellApplication deno; };
          own = {
            inherit dprint stryker;
            inherit (gritlint.packages.${pkgs.stdenv.hostPlatform.system}) gritlint gritlint-unwrapped;
            # scripts/tools/test-timings.ts for any pnpm workspace: `plan` asks
            # pnpm for the workspace's packages; `part` and `merge` read it.
            test-timings = denoTool {
              name = "test-timings";
              files = [ ./scripts/tools/test-timings.ts ];
              entry = "tools/test-timings.ts";
              permissions = "--allow-read --allow-write --allow-env --allow-run=pnpm";
              runtimeInputs = [ pkgs.pnpm_12 ];
            };
            inherit (pkgs) postgresql_17;
            # Bun runs the tooling/* packages; nixpkgs pinned by flake.lock fixes its version
            # for the dev shell and for CI, which puts this output on PATH.
            inherit (pkgs) bun;
            comment-checker = sandboxed;
            comment-checker-unwrapped = unwrapped;
            boa-cell-gate = boaCellGateFor pkgs;
            default = dprint;
          };
          clashes = builtins.attrNames (builtins.intersectAttrs own workspace);
        in
        assert clashes == [ ] || throw "flake.nix: workspace packages ${lib.concatStringsSep ", " clashes} collide with flake packages";
        workspace // own);

      checks = forEachSystem (pkgs: {
        test-timings = self.packages.${pkgs.stdenv.hostPlatform.system}.test-timings;
        boa-engine-wasm32 = (rustPlatformFor pkgs).buildRustPackage {
          pname = "boa-engine-wasm32";
          version = "0.22.0";
          src = self;
          cargoLock.lockFile = ./Cargo.lock;
          nativeBuildInputs = [ pkgs.lld ];
          cargoBuildFlags = [
            "-p"
            "boa_engine"
            "--no-default-features"
            "--features"
            "js"
            "--target"
            "wasm32-unknown-unknown"
          ];
          buildType = "debug";
          doCheck = false;
        };
      });

      devShells = forEachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = [
            self.packages.${pkgs.stdenv.hostPlatform.system}.dprint
            self.packages.${pkgs.stdenv.hostPlatform.system}.stryker
            self.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker
            pnpm-release-management.packages.${pkgs.stdenv.hostPlatform.system}.sandbox
            pkgs.nodejs_26
            pkgs.pnpm_12
            pkgs.deno
            self.packages.${pkgs.stdenv.hostPlatform.system}.bun
            (rustToolchainFor pkgs)
            bend.packages.${pkgs.stdenv.hostPlatform.system}.bend-with-bendtt
            self.packages.${pkgs.stdenv.hostPlatform.system}.boa-cell-gate
          ];
          SANDBOX_PNPM_STORE = self.packages.${pkgs.stdenv.hostPlatform.system}.pnpm-store;
          # `.stryker` is the Stryker tree's lib/node_modules: the `link:` the packages
          # that type their configs install, and the paths scripts/deno.jsonc maps.
          shellHook = ''
            ln -sfn ${self.packages.${pkgs.stdenv.hostPlatform.system}.stryker}/lib/node_modules "$(git rev-parse --show-toplevel)/.stryker"
          '';
        };
      });
    };
}
