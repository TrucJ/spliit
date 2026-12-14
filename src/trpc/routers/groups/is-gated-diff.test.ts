import { isGatedDiff } from './is-gated-diff'

const existingGroup = {
  name: 'Trip',
  information: '',
  currency: '$',
  currencyCode: 'USD',
  participants: [
    { id: 'caller', name: 'Me', email: 'me@x.com' },
    { id: 'other', name: 'Alice', email: 'alice@x.com' },
  ],
  // isGatedDiff only reads the fields above; cast past the rest of
  // getGroup's real return shape to keep this fixture small.
} as unknown as Parameters<typeof isGatedDiff>[0]

const baseFormValues = {
  name: 'Trip',
  information: '',
  currency: '$',
  currencyCode: 'USD',
  participants: [
    { id: 'caller', email: 'me@x.com', name: 'Me' },
    { id: 'other', email: 'alice@x.com', name: 'Alice' },
  ],
}

describe('isGatedDiff', () => {
  it('is not gated when nothing changed', () => {
    expect(isGatedDiff(existingGroup, baseFormValues, 'caller')).toBe(false)
  })

  it('is not gated by a non-Admin renaming only their own row', () => {
    expect(
      isGatedDiff(
        existingGroup,
        {
          ...baseFormValues,
          participants: [
            { id: 'caller', email: 'me@x.com', name: 'My New Name' },
            { id: 'other', email: 'alice@x.com', name: 'Alice' },
          ],
        },
        'caller',
      ),
    ).toBe(false)
  })

  it('is gated by a settings change', () => {
    expect(
      isGatedDiff(existingGroup, { ...baseFormValues, name: 'New name' }, 'caller'),
    ).toBe(true)
  })

  it('is gated by adding a participant', () => {
    expect(
      isGatedDiff(
        existingGroup,
        {
          ...baseFormValues,
          participants: [
            ...baseFormValues.participants,
            { email: 'new@x.com' },
          ],
        },
        'caller',
      ),
    ).toBe(true)
  })

  it('is gated by removing a participant', () => {
    expect(
      isGatedDiff(
        existingGroup,
        {
          ...baseFormValues,
          participants: [{ id: 'caller', email: 'me@x.com', name: 'Me' }],
        },
        'caller',
      ),
    ).toBe(true)
  })

  it('is gated by renaming someone else', () => {
    expect(
      isGatedDiff(
        existingGroup,
        {
          ...baseFormValues,
          participants: [
            { id: 'caller', email: 'me@x.com', name: 'Me' },
            { id: 'other', email: 'alice@x.com', name: 'Not Alice' },
          ],
        },
        'caller',
      ),
    ).toBe(true)
  })

  it('is gated by changing someone else\'s email', () => {
    expect(
      isGatedDiff(
        existingGroup,
        {
          ...baseFormValues,
          participants: [
            { id: 'caller', email: 'me@x.com', name: 'Me' },
            { id: 'other', email: 'hijacked@x.com', name: 'Alice' },
          ],
        },
        'caller',
      ),
    ).toBe(true)
  })

  it('is not gated by a non-Admin changing only their own email', () => {
    expect(
      isGatedDiff(
        existingGroup,
        {
          ...baseFormValues,
          participants: [
            { id: 'caller', email: 'my-new-address@x.com', name: 'Me' },
            { id: 'other', email: 'alice@x.com', name: 'Alice' },
          ],
        },
        'caller',
      ),
    ).toBe(false)
  })
})
