import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { AuthService } from './services/auth.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();

    // Keep the test offline: session restore would otherwise call the API.
    vi.spyOn(TestBed.inject(AuthService), 'ensureSessionInitialized').mockResolvedValue();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the navigation and the routed main content area', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('app-nav')).not.toBeNull();
    const main = compiled.querySelector('main.app-main');
    expect(main).not.toBeNull();
    expect(main?.querySelector('router-outlet')).not.toBeNull();
  });

  it('should initialize the auth session on startup in the browser', async () => {
    const auth = TestBed.inject(AuthService);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(auth.ensureSessionInitialized).toHaveBeenCalledTimes(1);
  });
});
