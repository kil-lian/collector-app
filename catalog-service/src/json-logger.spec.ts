import { JsonLogger } from './json-logger';

describe('JsonLogger', () => {
  let logger: JsonLogger;
  let writeSpy: jest.SpyInstance;

  beforeEach(() => {
    logger = new JsonLogger('catalog-service');
    writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    writeSpy.mockRestore();
  });

  const parseOutput = () => JSON.parse((writeSpy.mock.calls[0][0] as string).trim());

  it('logs INFO level via log()', () => {
    logger.log('test message', 'TestContext');
    const out = parseOutput();
    expect(out.level).toBe('INFO');
    expect(out.message).toBe('test message');
    expect(out.service).toBe('catalog-service');
  });

  it('logs ERROR with Error object and stack trace', () => {
    const error = new Error('fail');
    logger.error(error, error.stack, 'Ctx');
    const out = parseOutput();
    expect(out.level).toBe('ERROR');
    expect(out.message).toBe('fail');
    expect(out.trace).toBeDefined();
  });

  it('logs ERROR with string message', () => {
    logger.error('simple error', undefined, 'Ctx');
    expect(parseOutput().level).toBe('ERROR');
  });

  it('logs ERROR with non-stack trace as context', () => {
    logger.error('msg', 'SomeContext');
    expect(parseOutput().context).toBe('SomeContext');
  });

  it('logs WARN level', () => {
    logger.warn('warning');
    expect(parseOutput().level).toBe('WARN');
  });

  it('logs DEBUG level', () => {
    logger.debug('debug');
    expect(parseOutput().level).toBe('DEBUG');
  });

  it('logs VERBOSE level', () => {
    logger.verbose('verbose');
    expect(parseOutput().level).toBe('VERBOSE');
  });

  it('logs FATAL level', () => {
    logger.fatal('fatal');
    expect(parseOutput().level).toBe('FATAL');
  });

  it('stringifies non-string messages', () => {
    logger.log({ key: 'value' });
    expect(parseOutput().message).toBe('{"key":"value"}');
  });

  it('handles Error objects in log()', () => {
    logger.log(new Error('oops'));
    const out = parseOutput();
    expect(out.message).toBe('oops');
    expect(out.stack).toBeDefined();
  });
});
