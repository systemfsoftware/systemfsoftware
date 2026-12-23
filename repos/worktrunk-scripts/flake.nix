{
  description = "Worktrunk worktree hooks";

  nixConfig = {
    extra-substituters = "https://nix.systemfsoftware.com";
    extra-trusted-public-keys = "nix-cache-1:wXA8I4DayNW9q6enUyQA/P/nT38pGSTLt374t3gsn7M=";
  };

  inputs = {
    systemfsoftware.url = "github:systemfsoftware/systemfsoftware/28c192fc592cf72cc9d4297fcd5e6540a50d52f9";
    nixpkgs.follows = "systemfsoftware/nixpkgs";
  };

  outputs = { self, nixpkgs, systemfsoftware }:
    let
      lib = nixpkgs.lib;
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn: lib.genAttrs systems (system: fn nixpkgs.legacyPackages.${system});
    in
    {
      packages = forEachSystem (pkgs:
        let
          dprint = (systemfsoftware.lib.mkDprint { inherit pkgs; config = ./dprint.json; });
        in
        {
          inherit dprint;
          default = dprint;
        });

      devShells = forEachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = [
            (systemfsoftware.lib.mkDprint { inherit pkgs; config = ./dprint.json; })
            pkgs.deno
          ];
        };
      });
    };
}
