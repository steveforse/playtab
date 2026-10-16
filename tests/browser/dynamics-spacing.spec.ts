import fs from 'node:fs';
import { expect, test } from './fixtures';

test('keeps tablature dynamics clear of the lower beam', async ({ page }) => {
  const source = fs.readFileSync('tests/fixtures/techniques.musicxml', 'utf8')
    .replace('<divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type>', '<divisions>2</divisions><time><beats>2</beats><beat-type>4</beat-type>')
    .replaceAll('<duration>1</duration><type>quarter</type>', '<duration>1</duration><type>eighth</type>')
    .replace('    <note>', '    <direction placement="below"><direction-type><dynamics><mf/></dynamics></direction-type></direction>\n    <note>');

  await page.goto('/');
  await page.getByLabel('Choose tablature file').setInputFiles({
    name: 'dynamic-spacing.musicxml', mimeType: 'application/xml', buffer: Buffer.from(source),
  });
  const notation = page.getByTestId('notation');
  const dynamic = notation.locator('svg text').filter({ hasText: new RegExp(String.fromCodePoint(0xE52D)) });
  await expect(dynamic).toHaveCount(1, { timeout: 45000 });

  const gap = await dynamic.evaluate(element => {
    const glyph = element as SVGTextElement;
    const group = glyph.parentElement!;
    const [, xText, yText] = group.getAttribute('transform')!.match(/translate\(([^ ]+) ([^)]+)\)/)!;
    const x = Number(xText);
    const baseline = Number(yText);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = getComputedStyle(glyph).font;
    const metrics = context.measureText(glyph.textContent ?? '');
    const halfWidth = metrics.width / 2;
    const beams = [...glyph.closest('svg')!.querySelectorAll('path')]
      .map(path => (path as SVGGraphicsElement).getBBox())
      .filter(box => box.width > 10 && box.height > 3 && box.height < 6
        && box.x < x + halfWidth && box.x + box.width > x - halfWidth)
      .sort((a, b) => Math.abs((a.x + a.width / 2) - x) - Math.abs((b.x + b.width / 2) - x));
    const beam = beams[0];
    if (!beam) throw new Error('Could not find the beam beneath the dynamic.');
    return baseline - metrics.actualBoundingBoxAscent - (beam.y + beam.height);
  });
  expect(gap).toBeGreaterThanOrEqual(3.5);
});
