import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DatosFicticios } from './DatosFicticios'

// Spec 025, T2 (req. 1): la banda de las maquetas habla de «tu empresa».

afterEach(cleanup)

describe('DatosFicticios', () => {
  it('avisa que las cifras de la maqueta no son de tu empresa', () => {
    render(<DatosFicticios />)
    const banda = screen.getByRole('note')
    expect(banda.textContent).toContain('Datos ficticios')
    expect(banda.textContent).toContain('Maqueta de diseño (spec 001b): las cifras no son de tu empresa')
  })
})
