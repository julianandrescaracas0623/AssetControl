import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Buscador } from './Buscador'

afterEach(cleanup)

describe('Buscador', () => {
  it('lleva lupa, nombre accesible sin etiqueta visible y avisa cada cambio', () => {
    const onCambio = vi.fn()
    const { container } = render(<Buscador etiqueta="Buscar en esta lista" valor="" onCambio={onCambio} placeholder="Silla, Box 1…" />)
    const campo = screen.getByRole('searchbox', { name: 'Buscar en esta lista' })
    expect(container.querySelector('label')).toBeNull()
    expect(container.querySelector('svg')).toBeTruthy()
    fireEvent.change(campo, { target: { value: 'silla' } })
    expect(onCambio).toHaveBeenCalledWith('silla')
  })
})
