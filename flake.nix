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
    tool-sandbox = {
      url = "github:systemfsoftware/tool-sandbox/d5defc77d1bf20678fb65f045ccf863dea2eab85";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # gritlint's own repository builds and gates the binary, and its rule
    # packs are compiled into it; this flake re-exports both variants.
    gritlint.url = "github:systemfsoftware/gritlint";
    # The compiler and proof checker packages/effect-machine builds and tests src/save-rule with. nix.systemfsoftware.com carries it.
    bend.url = "github:systemfsoftware/bend/5838603c692e02cd8c368b988394e34bf328cb0e";
    dprint-fork = {
      url = "github:systemfsoftware/dprint/3dac8fdad07a5d9acee28d0ddc50502e1a275cff";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    pnpm-release-management = {
      url = "github:systemfsoftware/pnpm-release-management/6d954b8b46dc3d06a49e175ae885e813e35223b0";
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
  };

  outputs = { self, nixpkgs, comment-checker, gritlint, tool-sandbox, bend, dprint-fork, pnpm-release-management, stryker-js-effect }:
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
          nativeBuildInputs = [ bend.packages.${pkgs.stdenv.hostPlatform.system}.default ];
        };
    in
    {
      lib = import ./nix/dprint-lib.nix { inherit self; };

      packages = forEachSystem (pkgs:
        let
          dprint = dprint-fork.packages.${pkgs.stdenv.hostPlatform.system}.dprint;
          dprint-unwrapped = dprint-fork.packages.${pkgs.stdenv.hostPlatform.system}.dprint-unwrapped;
          unwrapped = comment-checker.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker-unwrapped;
          sandboxed = comment-checker.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker;
          workspace = workspaceOf pkgs;
          stryker = stryker-js-effect.packages.${pkgs.stdenv.hostPlatform.system}.stryker;
          denoTool = import ./nix/deno-tool.nix { inherit (pkgs) lib writeShellApplication deno; };
          own = {
            inherit dprint dprint-unwrapped stryker;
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
            bend = bend.packages.${pkgs.stdenv.hostPlatform.system}.default;
            # Bun runs the tooling/* packages; nixpkgs pinned by flake.lock fixes its version
            # for the dev shell and for CI, which puts this output on PATH.
            inherit (pkgs) bun;
            fallow = pkgs.callPackage ./nix/fallow.nix {
              wrapSandboxed = tool-sandbox.lib.wrapSandboxed pkgs;
            };
            comment-checker = sandboxed;
            comment-checker-unwrapped = unwrapped;
            default = dprint;
          };
          clashes = builtins.attrNames (builtins.intersectAttrs own workspace);
        in
        assert clashes == [ ] || throw "flake.nix: workspace packages ${lib.concatStringsSep ", " clashes} collide with flake packages";
        workspace // own);

      checks = forEachSystem (pkgs: {
        test-timings = self.packages.${pkgs.stdenv.hostPlatform.system}.test-timings;
      });

      devShells = forEachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = [
            self.packages.${pkgs.stdenv.hostPlatform.system}.dprint
            self.packages.${pkgs.stdenv.hostPlatform.system}.stryker
            self.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker
            self.packages.${pkgs.stdenv.hostPlatform.system}.fallow
            self.packages.${pkgs.stdenv.hostPlatform.system}.bend
            pnpm-release-management.packages.${pkgs.stdenv.hostPlatform.system}.sandbox
            pkgs.nodejs_26
            pkgs.pnpm_12
            pkgs.deno
            self.packages.${pkgs.stdenv.hostPlatform.system}.bun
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
