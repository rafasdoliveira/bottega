import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { App } from './App'

describe('App', () => {
  it('exibe o título do aplicativo', () => {
    // Act
    render(<App />)

    // Assert
    expect(screen.getByRole('heading', { name: 'Bottega · Plataforma' })).toBeInTheDocument()
  })
})
