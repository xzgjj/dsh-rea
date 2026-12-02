/**
 * Test double for the REA CLI: behaviour is selected by the first positional
 * argument (the target) so the spawn path is exercised without an engine.
 */
const mode = process.argv[3]

if (mode === 'fail') {
  console.error('boom from fake rea')
  process.exit(3)
}

if (mode === 'sleep') {
  await new Promise(resolve => setTimeout(resolve, 10_000))
}

process.stdout.write(
  JSON.stringify({
    provider: { id: 'rea-workflow', name: 'Fake provider' },
    normalized_result: 'void main(void) { return; }',
  }),
)
