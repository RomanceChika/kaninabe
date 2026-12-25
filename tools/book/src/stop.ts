/** A verdict cannot be reached. It ends the run with exit code 2 and says why. */
export class Stop extends Error {
  override toString(): string {
    return this.message;
  }
}
