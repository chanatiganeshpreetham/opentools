import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BmiCalculator, DiscountCalculator, TipCalculator } from './dev/Calculators'
import TimeZoneConverter from './dev/TimeZoneConverter'
import ImageToBase64 from './image/ImageToBase64'
import {
  CaesarCipher,
  LoremIpsum,
  MorseCode,
  NumberToWords,
  RomanNumerals,
  SlugGenerator,
  StringEscape,
  TextHexBinary,
} from './text/Converters'

const type = async (label: string | RegExp, text: string) => {
  const user = userEvent.setup()
  const el = screen.getByLabelText(label)
  await user.clear(el)
  if (text) {
    await user.click(el)
    await user.paste(text)
  }
}

describe('text converters wiring', () => {
  it('Roman numerals: both directions and a strict-form error', async () => {
    render(<RomanNumerals />)
    await type(/A number/, '1994')
    expect(screen.getByTestId('roman-result')).toHaveTextContent('MCMXCIV')
    await type(/A number/, 'xiv')
    expect(screen.getByTestId('roman-result')).toHaveTextContent('Number: 14')
    await type(/A number/, 'IIII')
    expect(screen.getByRole('alert')).toHaveTextContent('standard Roman numeral')
    await type(/A number/, '')
    expect(screen.queryByTestId('roman-result')).toBeNull()
  })
  it('Number to words: cardinal and ordinal, British style, bad input', async () => {
    render(<NumberToWords />)
    await type('Whole number', '1,234')
    expect(screen.getByTestId('words-cardinal')).toHaveTextContent(
      'one thousand two hundred thirty-four',
    )
    expect(screen.getByTestId('words-ordinal')).toHaveTextContent('thirty-fourth (1234th)')
    await userEvent.setup().selectOptions(screen.getByLabelText('Style'), 'british')
    expect(screen.getByTestId('words-cardinal')).toHaveTextContent('two hundred and thirty-four')
    await type('Whole number', '1.5')
    expect(screen.getByRole('alert')).toHaveTextContent('Only whole numbers')
  })
  it('Caesar: default ROT13 and shift validation', async () => {
    render(<CaesarCipher />)
    await type('Text', 'Hello')
    expect(screen.getByLabelText('Result')).toHaveValue('Uryyb')
    await type(/Shift/, 'x')
    expect(screen.getByRole('alert')).toHaveTextContent('whole number')
  })
  it('Hex and binary', async () => {
    render(<TextHexBinary />)
    await type('Text', 'Hi')
    expect(screen.getByLabelText('Result')).toHaveValue('48 69')
    await userEvent.setup().selectOptions(screen.getByLabelText('Format'), 'binary')
    expect(screen.getByLabelText('Result')).toHaveValue('01001000 01101001')
  })
  it('Morse reports unsupported characters', async () => {
    render(<MorseCode />)
    await type('Text', 'SOS #')
    expect(screen.getByLabelText('Result')).toHaveValue('... --- ...')
    expect(screen.getByText(/Left out because Morse has no code/)).toBeInTheDocument()
  })
  it('Slug, escape and lorem', async () => {
    const { unmount } = render(<SlugGenerator />)
    await type(/Title or text/, 'Crème Brûlée & Co.')
    expect(screen.getByLabelText('Slug')).toHaveValue('creme-brulee-and-co')
    unmount()
    const e = render(<StringEscape />)
    await type('Text', 'a"b\nc')
    expect(screen.getByLabelText('Result')).toHaveValue('a\\"b\\nc')
    await userEvent.setup().selectOptions(screen.getByLabelText('Kind'), 'sql')
    expect(screen.getByRole('note')).toHaveTextContent('not a security feature')
    e.unmount()
    render(<LoremIpsum />)
    expect((screen.getByLabelText('Placeholder text') as HTMLTextAreaElement).value).toMatch(
      /^Lorem ipsum dolor sit amet,/,
    )
    await type(/How many/, '0')
    expect(screen.getByRole('alert')).toHaveTextContent('Choose 1 to')
  })
})

describe('calculators wiring', () => {
  it('BMI shows value, category, and refuses an impossible height', async () => {
    render(<BmiCalculator />)
    await type('Weight (kg)', '70')
    await type('Height (cm)', '175')
    expect(screen.getByTestId('bmi-value')).toHaveTextContent('22.9')
    expect(screen.getByTestId('bmi-category')).toHaveTextContent('Normal range')
    expect(screen.getByText(/not medical advice/)).toBeInTheDocument()
    await type('Height (cm)', '20')
    expect(screen.getByRole('alert')).toHaveTextContent('between 50 cm')
  })
  it('Discount, with second discount and tax', async () => {
    render(<DiscountCalculator />)
    await type('Original price', '200')
    await type('Discount (%)', '25')
    expect(screen.getByTestId('disc-sale')).toHaveTextContent('150.00')
    await type(/Second discount/, '10')
    expect(screen.getByTestId('disc-sale')).toHaveTextContent('135.00')
    await type(/Sales tax/, '10')
    expect(screen.getByTestId('disc-total')).toHaveTextContent('148.50')
  })
  it('Tip and split explains uneven shares', async () => {
    render(<TipCalculator />)
    await type('Bill amount', '100')
    await type('People', '3')
    expect(screen.getByTestId('tip-total')).toHaveTextContent('115.00')
    expect(screen.getByTestId('tip-share')).toHaveTextContent('38.33 or 38.34')
    expect(screen.getByTestId('tip-split-note')).toHaveTextContent('add up to the total exactly')
  })
})

describe('time zone converter', () => {
  it('shows the gap warning for a time that does not exist', async () => {
    render(<TimeZoneConverter />)
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText('From time zone'), 'America/New_York')
    const date = screen.getByLabelText('Date') as HTMLInputElement
    const time = screen.getByLabelText(/Time \(24-hour\)/) as HTMLInputElement
    await user.clear(date)
    await user.type(date, '2024-03-10')
    await user.clear(time)
    await user.type(time, '02:30')
    expect(screen.getByText(/does not exist in America\/New_York/)).toBeInTheDocument()
    expect(screen.getByTestId('tz-UTC')).toHaveTextContent('2024-03-10 07:30')
  })
})

describe('image to base64', () => {
  it('rejects text that is not an image with a reason, in the Base64-to-image direction', async () => {
    render(<ImageToBase64 />)
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText('Direction'), 'from')
    await type(/Base64 text or data URI/, 'aGVsbG8=')
    expect(screen.getByRole('alert')).toHaveTextContent('not a recognised image')
  })
})
