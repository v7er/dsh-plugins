/**
 * Lane layout for the compact commit graph in the split pane's header.
 * Newest commit first, one column per commit; merges fan out to a new lane.
 */

/** The graph only needs identity and parents; subjects stay in the rail. */
export interface GraphCommit {
  hash: string
  parents: string[]
}

export interface GraphNode {
  hash: string
  /** Lane index, clamped to the render cap. */
  lane: number
}

export interface GraphEdge {
  /** Row (column) of the child commit. */
  fromRow: number
  fromLane: number
  /** Row (column) of the parent commit. */
  toRow: number
  toLane: number
}

export interface GitGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** Lanes actually used, at most the cap. */
  lanes: number
}

/** More lanes than this stop reading as a compact strip. */
export const GRAPH_LANE_CAP = 5

/**
 * Lay commits out in columns and lanes.
 *
 * A lane holds the hash it is waiting for. The commit that matches takes that
 * lane; its first parent inherits it and extra merge parents take a free lane.
 * Parents outside the window are dropped, so a short log still lays out cleanly.
 * @param commits - newest first, as `git log` returns them.
 * @param laneCap - maximum lanes to draw; deeper lanes share the last one.
 * @returns nodes, merge edges, and the lane count to reserve.
 */
export function buildGraph(commits: GraphCommit[], laneCap = GRAPH_LANE_CAP): GitGraph {
  const cap = Math.max(1, laneCap)
  const lanes: Array<string | undefined> = []
  const nodes: GraphNode[] = []
  const nodeByHash = new Map<string, GraphNode>()
  for (const commit of commits) {
    let lane = lanes.indexOf(commit.hash)
    if (lane === -1) {
      lane = lanes.indexOf(undefined)
      if (lane === -1) lane = lanes.length
      lanes[lane] = commit.hash
    }
    const node: GraphNode = { hash: commit.hash, lane: Math.min(lane, cap - 1) }
    nodes.push(node)
    nodeByHash.set(commit.hash, node)
    const parents = commit.parents.filter((parent) => parent !== '')
    const first = parents[0]
    // A lane already waiting for this parent keeps it; the current lane frees up.
    const taken = first === undefined ? -1 : lanes.indexOf(first)
    lanes[lane] = taken !== -1 && taken !== lane ? undefined : first
    for (const parent of parents.slice(1)) {
      if (lanes.includes(parent)) continue
      let slot = lanes.indexOf(undefined)
      if (slot === -1) slot = lanes.length
      lanes[slot] = parent
    }
  }
  const edges: GraphEdge[] = []
  nodes.forEach((node, row) => {
    const commit = commits[row]
    if (commit === undefined) return
    for (const parent of commit.parents) {
      const target = nodeByHash.get(parent)
      if (target === undefined) continue
      edges.push({ fromRow: row, fromLane: node.lane, toRow: nodes.indexOf(target), toLane: target.lane })
    }
  })
  const used = nodes.reduce((max, node) => Math.max(max, node.lane), 0) + 1
  return { nodes, edges, lanes: Math.min(used, cap) }
}
