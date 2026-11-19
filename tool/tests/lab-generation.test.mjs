import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, generationRequest } from "../lab/generation.mjs";
test("맵 크기와 채움 목표를 적용하며 남은 칸을 자동으로 채우지 않는다", () => {
  const request = generationRequest({ ...DEFAULT_CONFIG, width: 30, height: 20, density: 25, uniformity: 80 }, 42);
  assert.deepEqual(request.stage.grid_size, [30,20]);
  assert.equal(request.placement.cells.length, 600);
  assert.deepEqual(request.placement.cells.at(-1), [30,20]);
  assert.equal(request.placement.stage1, 25);
  assert.equal(request.placement.fill, 0);
  assert.equal(request.placement.settings.uniformity, 80);
  assert.equal(request.seed, 42);
});
test("범위를 벗어난 크기와 역전된 길이는 생성 전에 거부한다", () => {
  for (const change of [{width:0},{height:41},{density:101},{uniformity:-1},{width:12.5},{minLength:10,maxLength:2}]) {
    assert.throws(() => generationRequest({...DEFAULT_CONFIG,...change}));
  }
});
