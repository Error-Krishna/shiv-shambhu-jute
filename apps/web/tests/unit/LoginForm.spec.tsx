import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/features/auth/LoginForm';

describe('LoginForm', () => {
  it('renders accessible email and password inputs and submits credentials', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<LoginForm onLogin={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'owner@jute.example' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'StrongPassword#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith('owner@jute.example', 'StrongPassword#2026');
    });
  });

  it('displays server error messages safely in an alert region', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('Invalid email or password.'));
    render(<LoginForm onLogin={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'owner@jute.example' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'WrongPassword#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  });
});
