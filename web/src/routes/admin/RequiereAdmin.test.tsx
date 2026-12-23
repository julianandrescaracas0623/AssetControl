import { cleanup, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import { routes } from '@/router'
import { simularEscritorio } from '@/test/matchMedia'
import { simularSesion } from '@/test/sesion'

// Spec 025, T2 (req. 1): «Sin permiso» habla de la empresa, no de un sector. Es
// presentación: el servidor responde 403 a un contador en los endpoints del admin.

afterEach(cleanup)

describe('RequiereAdmin: pantalla «Sin permiso»', () => {
  it('el contador lee que la pantalla es de los administradores de la empresa y a quién pedírselo', async () => {
    simularEscritorio()
    simularSesion('contador')
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/usuarios'] })} />)
    expect(await screen.findByRole('heading', { level: 1, name: 'No tienes permiso para ver esto' })).toBeTruthy()
    expect(screen.getByText('Esta parte es solo para administradores de la empresa.')).toBeTruthy()
    expect(screen.getByText('Si necesitas algo de aquí, pídeselo al administrador de la empresa.')).toBeTruthy()
  })
})
