export type Cell = [number, number];

export type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT";

export type Arrow = {
  id: string;
  head_cell: Cell;
  cells: Cell[];
  direction: Direction;
};

export type Stage = {
  id: string;
  grid_size: Cell;
  blocked_cells: Cell[];
  arrows: Arrow[];
};

export type Analysis = {
  available_arrow_ids: string[];
  blockers_by_arrow: Record<string, string[]>;
  dependents_by_arrow: Record<string, string[]>;
  solution_order: string[];
  dependency_depth: number;
  solution_status: "solved" | "unsolvable";
  path_scope: string;
};

export type PlacementMetrics = { arrow_count: number; occupied_tiles: number; contact_count: number; blocked_count: number; blocker_ratio?: number; turn_ratio: number };
