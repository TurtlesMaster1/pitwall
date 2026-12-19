"""Render the private guide with a synthetic track and no network."""
from pathlib import Path
import shutil
import subprocess

import pytest


@pytest.mark.skipif(not shutil.which("node"), reason="requires Node")
def test_decision_overlay(tmp_path):
    js = Path(__file__).resolve().parents[2] / "static/js"
    (tmp_path / "ui").mkdir()
    shutil.copy(js / "ui/decisions.js", tmp_path / "ui")
    shutil.copy(js / "fmt.js", tmp_path)
    (tmp_path / "package.json").write_text('{"type":"module"}')
    (tmp_path / "store.js").write_text("export const S = {}, selectedCar = () => S.car;")
    (tmp_path / "net.js").write_text("export const api = async () => globalThis.response;")
    subprocess.run(["node", "--input-type=module"], cwd=tmp_path, text=True, check=True, input="""
import assert from "node:assert/strict";
import { S } from "./store.js";
import { toggleDecisions, stopDecisions, decisionPanel, decisionFor, drawDecision } from "./ui/decisions.js";
globalThis.document = { body: {classList:{contains:()=>false}} };
S.auth = {user:"a",token:"t"};
S.car = {id:1,owner:"a",s:0,x:20,y:0,v:25,h:0};
S.selected = 1;
S.track = {length:400,centerline:[[0,0],[100,0],[100,100],[0,100]],s:[0,100,200,300],heading:[0,0,1.57,3.14]};
globalThis.response = {cars:{1:{intent:"<img>",line:2,target_speed:50,braking_distance:30}}};
toggleDecisions();
await new Promise(resolve=>setTimeout(resolve,0));
assert.ok(decisionPanel(S.car).includes("&lt;img&gt;"));
assert.ok(decisionPanel(S.car).includes("180 km/h"));
const starts = [];
const ctx = {save(){},restore(){},beginPath(){},setLineDash(){},stroke(){},lineTo(){},moveTo(...p){starts.push(p)}};
drawDecision(ctx, S.car, [], decisionFor(S.car), (x,y)=>[x,y]);
assert.deepEqual(starts[0],[23,2]);
assert.deepEqual(starts.at(-1),[50,0]);
S.auth.token = "other";
assert.equal(decisionFor(S.car),null);
assert.equal(decisionPanel({...S.car,owner:"other"}),"");
stopDecisions();
assert.equal(decisionFor(S.car),null);
""")
