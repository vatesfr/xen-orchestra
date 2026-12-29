// For a test expecting a failure the code under test logs: keeps the expected error out of the test output, for this
// test only
export function silenceConsoleError() {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

  onTestFinished(() => consoleError.mockRestore())

  return consoleError
}
