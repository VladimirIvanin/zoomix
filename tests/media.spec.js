import { test, expect, fixture, ready, openKeyboard, delayedImage, settle } from './helpers.js';

const state = root => root.evaluate(el => Zoomix.get(el)?.getState());

test('the HTML media query restores the photo between breakpoint crossings', async ({ page }) => {
  await page.setViewportSize({ width: 767, height: 800 });
  await page.route('**' + fixture, async route => {
    const response = await route.fetch();
    const html = (await response.text()).replace('data-zoomix="inner"', 'data-zoomix="inner" data-zoom-enabled-when="(min-width: 768px)"');
    await route.fulfill({ response, body: html });
  });
  await page.goto(fixture);
  const root = page.locator('#photo');
  await expect.poll(async () => (await state(root))?.enabled).toBe(false);
  await expect(root).not.toHaveClass(/zoomix-root|zoomix-anchor/);
  expect(await root.getAttribute('tabindex')).toBeNull();
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
  await root.hover();
  await root.evaluate(el => Zoomix.get(el).open());
  expect((await state(root)).active).toBe(false);

  await page.setViewportSize({ width: 768, height: 800 });
  await expect(root).toHaveAttribute('role', 'button');
  await openKeyboard(page, root);
  await root.evaluate(el => {
    const clone = el.cloneNode(true);
    clone.id = 'zoom-clone';
    el.after(clone);
  });
  const clone = page.locator('#zoom-clone');
  await expect(clone).toHaveAttribute('aria-pressed', 'false');
  await page.setViewportSize({ width: 767, height: 800 });
  await expect(page.locator('.zoomix-view')).toHaveCount(0);
  await expect(root).not.toHaveClass(/zoomix-root|zoomix-anchor/);
  await expect(clone).not.toHaveClass(/zoomix-root|zoomix-anchor/);
  expect(await clone.getAttribute('tabindex')).toBeNull();
  expect((await state(clone)).enabled).toBe(false);
  expect(await root.getAttribute('aria-pressed')).toBeNull();
  expect((await state(root)).enabled).toBe(false);

  await root.evaluate(el => { el.dataset.zoomEnabledWhen = '(max-width: 767px)'; });
  await expect(root).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.zoomix-view')).toHaveCount(0);
  await openKeyboard(page, root);
  await root.evaluate(el => {
    window.oldZoom = Zoomix.get(el);
    el.remove();
  });
  await expect.poll(() => page.evaluate(() => oldZoom.signal.aborted)).toBe(true);
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(page.locator('.zoomix-view')).toHaveCount(0);
});

test('scope media can be changed and combines with manual enable and HTML defaults', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  const root = await ready(page);
  await root.evaluate(el => {
    Zoomix.get(el).destroy();
    el.removeAttribute('data-zoomix');
    el.classList.add('managed');
    el.setAttribute('role', 'img');
    el.dataset.zoomEnabledWhen = '(min-width: 1200px)';
    window.scope = Zoomix.mount(el.parentElement, { selector: '.managed', options: { enabledWhen: '(min-width: 800px)' } });
  });
  await openKeyboard(page, root);
  await page.evaluate(() => scope.update({ enabledWhen: '(min-width: 1000px)' }));
  await expect(root).toHaveAttribute('role', 'img');
  await expect(page.locator('.zoomix-view')).toHaveCount(0);
  await root.evaluate(el => {
    const next = document.createElement('div');
    next.className = 'managed';
    next.append(el.querySelector('img').cloneNode());
    el.after(next);
  });
  await expect.poll(() => page.evaluate(() => scope.getInstances().map(zoom => zoom.getState().enabled))).toEqual([false, false]);
  await page.evaluate(() => scope.disable());
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(root).toHaveAttribute('role', 'button');
  expect((await state(root)).enabled).toBe(false);
  await page.evaluate(() => scope.enable());
  expect((await state(root)).enabled).toBe(true);
  await page.evaluate(() => scope.update({ enabledWhen: undefined }));
  expect((await state(root)).enabled).toBe(false);
  await page.evaluate(() => scope.update({ enabledWhen: null }));
  await openKeyboard(page, root);
});

test('a late detail image cannot reopen the zoom after the media query stops matching', async ({ page }) => {
  const root = await ready(page);
  const image = await delayedImage(page, '/media-breakpoint.png');
  const response = page.waitForResponse('**/media-breakpoint.png');
  await root.evaluate(el => {
    el.querySelector('img').dataset.zoomSrc = '/media-breakpoint.png';
    const zoom = Zoomix.get(el);
    zoom.update({ enabledWhen: '(min-width: 768px)' });
    zoom.open();
  });
  await expect.poll(image.count).toBe(1);
  await page.setViewportSize({ width: 767, height: 800 });
  await expect.poll(async () => {
    const { enabled, active, loading } = await state(root);
    return { enabled, active, loading };
  }).toEqual({ enabled: false, active: false, loading: false });
  image.release(false);
  await response;
  await settle(page);
  await expect(page.locator('.zoomix-view')).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 800 });
  await expect(root).toHaveAttribute('role', 'button');
  await openKeyboard(page, root);
});
