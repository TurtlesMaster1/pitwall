"""Team anthems and videos may be YouTube links, which play through the privacy-enhanced embed."""
from pathlib import Path
import shutil
import subprocess

import pytest

CHECK = """
import assert from "node:assert/strict";
import { youtubeEmbed } from "./fmt.js";
const embed = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1";
for (const link of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "https://youtu.be/dQw4w9WgXcQ?si=x",
                    "https://m.youtube.com/watch?v=dQw4w9WgXcQ", "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
                    "https://youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"])
  assert.equal(youtubeEmbed(link), embed, link);
assert.equal(youtubeEmbed("https://youtu.be/dQw4w9WgXcQ", true), embed + "&loop=1&playlist=dQw4w9WgXcQ");
for (const link of ["https://example.com/anthem.mp3", "http://www.youtube.com/watch?v=dQw4w9WgXcQ",
                    "https://evil.com/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
                    "https://www.youtube.com/watch?v=bad\\"id<x>", "https://www.youtube.com/channel/UC123",
                    "https://a@youtu.be/dQw4w9WgXcQ", "not a url", ""])
  assert.equal(youtubeEmbed(link), null, link);
"""


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_youtube_links_embed(tmp_path):
    shutil.copy(Path(__file__).resolve().parents[2] / "static" / "js" / "fmt.js", tmp_path)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    subprocess.run(["node", "--input-type=module", "-e", CHECK], cwd=tmp_path, check=True)
