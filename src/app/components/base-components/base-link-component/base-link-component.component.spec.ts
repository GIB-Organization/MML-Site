import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BaseLinkComponentComponent } from './base-link-component.component';

@Component({
  standalone: true,
  imports: [BaseLinkComponentComponent],
  template: `<app-base-link-component [external]="true" [path]="path" [download]="download">text</app-base-link-component>`
})
class HostComponent {
  path = '';
  download: string | null = null;
}

describe('BaseLinkComponentComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideRouter([])] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
  });

  function anchor(path: string, download: string | null = null): HTMLAnchorElement | null {
    host.path = path;
    host.download = download;
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.path = path;
    fixture.componentInstance.download = download;
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('a');
  }

  it('T065-02 renders a valid https link with rel noopener noreferrer', () => {
    const a = anchor('https://facebook.com/x')!;
    expect(a.getAttribute('href')).toBe('https://facebook.com/x');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('T065-02 renders no anchor at all for a javascript: address', () => {
    expect(anchor('javascript:alert(1)')).toBeNull();
  });

  it('T065-02 renders no anchor for data: or an empty address', () => {
    expect(anchor('data:text/html,<b>x</b>')).toBeNull();
    expect(anchor('')).toBeNull();
  });

  it('T065-03 still renders tel and mailto links', () => {
    expect(anchor('tel:+966500000000')!.getAttribute('href')).toBe('tel:+966500000000');
    expect(anchor('mailto:a@b.sa')!.getAttribute('href')).toBe('mailto:a@b.sa');
  });

  it('T065-05 keeps the download attribute', () => {
    expect(anchor('https://api.example/Invoices/x.pdf', 'x.pdf')!.hasAttribute('download')).toBeTrue();
  });
});

@Component({
  standalone: true,
  imports: [BaseLinkComponentComponent],
  template: `<app-base-link-component path="/" section="#faqs" classes="foot">FAQ</app-base-link-component>`
})
class SectionHostComponent {}

describe('BaseLinkComponentComponent section link (VULN-065)', () => {
  it('renders a button, not a javascript: anchor, and keeps the classes', async () => {
    await TestBed.configureTestingModule({ imports: [SectionHostComponent], providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(SectionHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const button = el.querySelector('button')!;
    expect(button).toBeTruthy();
    expect(button.getAttribute('type')).toBe('button');
    expect(button.classList).toContain('foot');
    expect(button.textContent).toContain('FAQ');
    expect(el.querySelector('a[href^="javascript"]')).toBeNull();
    expect(el.innerHTML).not.toContain('javascript:');
  });
});
