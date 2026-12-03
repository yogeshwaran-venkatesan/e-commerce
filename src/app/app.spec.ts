import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { App } from './app';
import { ShopConfigService } from './core/config/shop-config.service';

describe('App shell', () => {
  it('shows the "shop not found" screen when no shop resolved', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideTranslateService()],
    }).compileComponents();
    await TestBed.inject(ShopConfigService).init();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const h1 = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(h1?.textContent).toContain('common.shopNotFound.title');
  });
});
