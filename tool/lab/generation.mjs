export const DEFAULT_CONFIG = Object.freeze({ width: 20, height: 15, density: 40, uniformity: 0, minLength: 2, maxLength: 8 });
export function generationRequest(input = DEFAULT_CONFIG, seed = Math.floor(Math.random() * 2147483647)) {
  if (!input || typeof input !== "object") throw Error("생성 조건을 확인해 주세요.");
  const config = {};
  for (const [name, min, max] of [["width",4,40],["height",4,40],["density",5,95],["uniformity",0,100],["minLength",2,100],["maxLength",2,100]]) {
    const value = input[name];
    if (!Number.isInteger(value) || value < min || value > max) throw Error("맵 크기·채움 비율·길이의 입력 범위를 확인해 주세요.");
    config[name] = value;
  }
  if (config.minLength > config.maxLength) throw Error("최소 길이는 최대 길이 이하여야 합니다.");
  const { width, height, density, uniformity, minLength, maxLength } = config;
  const stage = { id: "STAGE-LAB", grid_size: [width, height], blocked_cells: [], arrows: [] };
  const cells = Array.from({ length: width * height }, (_, i) => [i % width + 1, Math.floor(i / width) + 1]);
  return { config, seed, stage, placement: { cells, stage1: density, fill: 0, min_length: minLength, max_length: maxLength, seed, settings: { uniformity, scopes: [], rules: [] } } };
}
