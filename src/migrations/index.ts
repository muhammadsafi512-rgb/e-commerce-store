import * as migration_20261130_130311_baseline from './20261130_130311_baseline';

export const migrations = [
  {
    up: migration_20261130_130311_baseline.up,
    down: migration_20261130_130311_baseline.down,
    name: '20261130_130311_baseline'
  },
];
