/**
 * dsh-rea CLI: operational checks for the bundle and the isolated runtime.
 * Commands: doctor | verify | plan | analyze | catalog (see docs/CLI.md).
 */

const USAGE = `dsh-rea <command> [options]

Commands:
  doctor   check Node, REA, Ghidra and JDK readiness
  verify   validate the bundle manifest and packaged files
  plan     print the bundle's MCP row and config as YAML
  analyze  run one REA analysis through the isolated Node runtime
  catalog  print the tool catalog

Run "dsh-rea <command> --help" for command options.`

const argv = process.argv.slice(2)
const command = argv[0]

if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
  console.log(USAGE)
  process.exit(command === undefined ? 2 : 0)
}

if (command === '--version') {
  console.log('dsh-rea 0.1.0')
  process.exit(0)
}

console.error(`dsh-rea: command "${command}" is not implemented yet`)
process.exit(2)
