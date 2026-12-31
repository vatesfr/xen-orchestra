import { readFileSync } from 'node:fs'

// The fixtures are real exchanges with a Windows Server 2022, recorded by tests/capture-fixtures.py

export function readFixture(name: string): string {
  return readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), 'utf8')
}
