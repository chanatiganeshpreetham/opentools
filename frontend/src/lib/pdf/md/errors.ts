import { DevError } from '../../dev/errors'

/** A problem the user can fix: shown as is (DevError is the class the tool pages show messages for). */
export class MdError extends DevError {
  constructor(message: string) {
    super(message)
    this.name = 'MdError'
  }
}
