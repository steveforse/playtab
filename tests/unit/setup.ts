import { configure } from '@testing-library/dom';

// Role queries skip the visibility check unless a test asks for it. That check calls
// getComputedStyle on every element in the app (the ribbon, palette and inspector hold
// hundreds of buttons), which made jsdom's style engine most of each App test's time:
// the slowest test went from 22.6 s to 6.9 s with it off. A test that needs hidden
// elements left out passes `hidden: false`.
configure({ defaultHidden: true });
