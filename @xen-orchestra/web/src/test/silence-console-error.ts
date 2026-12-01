// For a test expecting a failure the code under test logs: keeps the expected error out of the test output. The spy
// lives on across tests, so it is handed back without the calls of the previous ones
export function silenceConsoleError() {
  return vi
    .spyOn(console, 'error')
    .mockImplementation(() => {})
    .mockClear()
}
