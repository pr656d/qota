class Qota < Formula
  desc "Local AI quota dashboard powered by CLIProxyAPI"
  homepage "https://github.com/pr656d/qota"
  url "https://github.com/pr656d/qota/archive/refs/tags/v0.2.0.tar.gz"
  sha256 "0000000000000000000000000000000000000000000000000000000000000000"
  license "MIT"
  head "https://github.com/pr656d/qota.git", branch: "main"

  depends_on "rust" => :build

  def install
    system "cargo", "install", *std_cargo_args
  end

  test do
    assert_match "qota 0.2.0", shell_output("#{bin}/qota --version")
  end
end
