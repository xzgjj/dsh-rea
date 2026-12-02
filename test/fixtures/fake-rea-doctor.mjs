/** Test double for `rea doctor`: exits 1 with an unhealthy JSON report. */
process.stdout.write(
  JSON.stringify({
    healthy: false,
    environment_healthy: false,
    providerInspections: [{ id: 'ghidra', available: true }],
  }),
)
process.exitCode = 1
