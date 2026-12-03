dev:
  pnpm dev

test:
  pnpm test

e2e:
  pnpm e2e

typecheck:
  pnpm typecheck

lint:
  pnpm lint

build:
  pnpm build

format:
  pnpm format

format-check:
  pnpm format:check

check: format-check typecheck lint test
