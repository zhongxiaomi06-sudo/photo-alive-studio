import { expect, test } from '@playwright/test';

for (const mode of ['quota', 'abort', 'commit']) {
  test('export transaction: ' + mode, async ({ page, context }) => {
    await page.goto('/');
    await page.waitForFunction(() => 'AppExport' in window);
    await page.evaluate(mode => {
      const app = Reflect.get(window, 'App');
      app.toast = (message: string) => { document.body.dataset.message = message; };
      app.makeThumb = (_src: string, _size: number, cb: (s: string) => void) => cb('');
      app.state.len = 1;
      app.state.fmt = 'gif';
      Reflect.get(window, 'PA').paintAt = () => {};
      if (mode === 'quota') {
        IDBObjectStore.prototype.put = () => { throw new DOMException('Full', 'QuotaExceededError'); };
      }
      if (mode === 'abort') {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(value) {
          const request = put.call(this, value);
          request.addEventListener('success', () => this.transaction.abort());
          return request;
        };
      }
      Reflect.get(window, 'AppExport').open();
      document.getElementById('doExport')!.click();
    }, mode);
    const message = mode === 'quota' ? /Not enough storage|空间不足/ :
      mode === 'abort' ? /Could not save|保存失败/ : /Saved to My Works|已存入/;
    await expect(page.locator('body')).toHaveAttribute('data-message', message);
    expect(await page.locator('#doneRow').evaluate(el => el.classList.contains('on'))).toBe(mode === 'commit');
    await expect(page.locator('#saveFallback')).toHaveCount(mode === 'commit' ? 0 : 1);
    await page.close();
    const reopened = await context.newPage();
    await reopened.goto('/');
    const sizes = await reopened.evaluate(() => new Promise<number[]>((resolve, reject) => {
      const req = indexedDB.open('photo-alive-works');
      req.onsuccess = () => {
        const rows = req.result.transaction('works').objectStore('works').getAll();
        rows.onsuccess = () => resolve(rows.result.map(row => row.file.size));
        rows.onerror = () => reject(rows.error);
      };
    }));
    expect(sizes.length).toBe(mode === 'commit' ? 1 : 0);
    if (mode === 'commit') expect(sizes[0]).toBeGreaterThan(0);
  });
}
