import { expect, test } from 'vitest';
import { render, screen } from '@/test/render';
import { LoadingPanel } from './LoadingPanel';

test('keeps the layout mounted and its contents inert until the data is ready', () => {
  const content = <button type="button">Report action</button>;
  const { rerender } = render(<LoadingPanel keepLayout>{content}</LoadingPanel>);
  const action = screen.getByRole('button', { name: 'Report action' });

  rerender(
    <LoadingPanel keepLayout isLoading>
      {content}
    </LoadingPanel>,
  );

  expect(action).toBeInTheDocument();
  expect(action).not.toBeVisible();
  expect(action.closest('[inert]')).not.toBeNull();
  expect(action.closest('[aria-busy="true"]')).not.toBeNull();

  rerender(<LoadingPanel keepLayout>{content}</LoadingPanel>);

  expect(screen.getByRole('button', { name: 'Report action' })).toBe(action);
});
