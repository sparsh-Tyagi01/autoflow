const test = require('node:test')
const assert = require('node:assert/strict')
const { compileGraph, nextStep } = require('./src/services/graph')
const nodes = ['trigger', 'condition', 'approval', 'transform'].map((type) => ({
  id: type,
  type,
  label: type,
  config:
    { condition: { contains: 'approve' }, transform: { template: 'OK' } }[
      type
    ] || {},
}))
const edges = [
  ['trigger', 'condition', ''],
  ['condition', 'approval', 'yes'],
  ['condition', 'transform', 'no'],
].map(([source, target, label], i) => ({
  source,
  target,
  label,
  id: String(i),
}))

test('condition follows its labelled output', () => {
  const graph = compileGraph({ nodes, edges })
  assert.equal(nextStep(graph, nodes[1], 'APPROVE this'), 'approval')
  assert.equal(nextStep(graph, nodes[1], 'discard'), 'transform')
})
test('rejects cyclic, incomplete and ambiguous graphs', () => {
  assert.throws(() => compileGraph({ nodes, edges: edges.slice(1) }))
  assert.throws(() =>
    compileGraph({
      nodes,
      edges: [...edges, { id: 'cycle', source: 'approval', target: 'trigger' }],
    }),
  )
  assert.throws(() => compileGraph({ nodes, edges: [...edges, edges[0]] }))
})
test('existing linear workflow preserves array order', () => {
  const graph = compileGraph({ nodes: [nodes[0], nodes[3]], edges: [] })
  assert.equal(nextStep(graph, nodes[0], ''), 'transform')
})

test('each delivery path must pass through approval', () => {
  const delivery = {
    id: 'out',
    label: 'Post',
    type: 'api',
    config: { destination: 'reports' },
  }
  assert.throws(() => compileGraph({ nodes: [nodes[0], delivery] }))
  assert.doesNotThrow(() =>
    compileGraph({ nodes: [nodes[0], nodes[2], delivery] }),
  )
})
