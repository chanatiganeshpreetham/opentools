import { formReducer, initialForm, tabOrder, MAX_FORM_HISTORY } from './fieldState'

describe('form state', () => {
  it('typing in one field is one undo step; blur ends the gesture; redo restores', () => {
    let s = initialForm({ a: '' })
    for (const v of ['h', 'he', 'hel'])
      s = formReducer(s, { type: 'set', key: 'a', value: v, gesture: 'a' })
    expect(s.past).toHaveLength(1)
    s = formReducer(s, { type: 'endGesture' })
    s = formReducer(s, { type: 'set', key: 'a', value: 'help', gesture: 'a' })
    expect(s.past).toHaveLength(2)
    s = formReducer(s, { type: 'undo' })
    expect(s.values.a).toBe('hel')
    s = formReducer(s, { type: 'undo' })
    expect(s.values.a).toBe('')
    s = formReducer(s, { type: 'redo' })
    expect(s.values.a).toBe('hel')
  })
  it('undo(redo(s)) is identity and a new edit clears redo; history is bounded', () => {
    let s = initialForm({ a: false })
    s = formReducer(s, { type: 'set', key: 'a', value: true })
    const before = s
    s = formReducer(formReducer(s, { type: 'undo' }), { type: 'redo' })
    expect(s.values).toEqual(before.values)
    s = formReducer(s, { type: 'undo' })
    s = formReducer(s, { type: 'set', key: 'b', value: 'x' })
    expect(s.future).toHaveLength(0)
    for (let i = 0; i < MAX_FORM_HISTORY + 50; i++)
      s = formReducer(s, { type: 'set', key: 'c', value: String(i) })
    expect(s.past.length).toBe(MAX_FORM_HISTORY)
  })
  it('tab order reads top to bottom, then left to right, page by page', () => {
    const items = [
      { id: 'c', page: 1, top: 10, left: 0 },
      { id: 'b', page: 0, top: 50, left: 0 },
      { id: 'a2', page: 0, top: 11, left: 200 },
      { id: 'a1', page: 0, top: 10, left: 20 },
    ]
    expect(tabOrder(items).map((i) => i.id)).toEqual(['a1', 'a2', 'b', 'c'])
  })
})
