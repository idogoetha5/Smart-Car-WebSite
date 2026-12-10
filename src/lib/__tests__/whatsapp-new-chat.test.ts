import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeNewChatNumber, renderInboxTemplate } from '@/lib/whatsapp-new-chat';
import { listInboxTemplates, sendInboxTemplate, supportedInboxTemplate, validTemplateValues } from '@/lib/whatsapp-inbox-templates';
const example = { name:'rental_update_fixture', language:'he', category:'UTILITY', status:'APPROVED', wabaId:'fixture-account', components:[{ type:'BODY', text:'שלום {{1}}, נשמח לסייע בהמשך הפנייה.' }] };
beforeEach(() => { vi.stubEnv('WHATSAPP_TRANSPORT','ycloud'); vi.stubEnv('WHATSAPP_YCLOUD_API_KEY','fixture-key'); vi.stubEnv('WHATSAPP_BUSINESS_PHONE','972501234567'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('new WhatsApp conversation', () => {
  it.each([['050-123-4567','972501234567'],['+1 (212) 555-0123','12125550123'],['0044 7700 900123','447700900123']])('normalizes %s', (input, result) => expect(normalizeNewChatNumber(input)).toBe(result));
  it.each(['', 'hello', '123', 'https://example.test', '++972501234567'])('rejects %s', input => expect(normalizeNewChatNumber(input)).toBeNull());
  it('only exposes approved utility templates for the selected business account', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ items: [{ phoneNumber:'+972501234567',wabaId:'fixture-account' },{phoneNumber:'+972501234568',wabaId:'other-account'}] })).mockResolvedValueOnce(Response.json({ items: [example, {...example, name:'wrong',wabaId:'other-account'}, {...example,name:'pending',status:'PENDING'}, {...example,name:'marketing',category:'MARKETING'}] }));
    vi.stubGlobal('fetch',fetch);
    const list = await listInboxTemplates(); expect(list).toHaveLength(1);
    expect(list[0].parameterCount).toBe(1);
    expect(fetch.mock.calls[1][0]).toContain('filter.wabaId=fixture-account');
  });
  it('rejects unsupported template structures and named variables', () => {
    expect(supportedInboxTemplate({...example,components:[{type:'BODY',text:'Hi {{customer}}'}]})).toBeNull();
    expect(supportedInboxTemplate({...example,components:[...example.components,{type:'BUTTONS'}]})).toBeNull();
  });
  it('renders and sends the actual approved text and values using provider template syntax', async () => {
    const template=supportedInboxTemplate(example)!;
    expect(validTemplateValues(template,['דן'])).toBe(true);
    expect(renderInboxTemplate(template,['דן'])).toBe('שלום דן, נשמח לסייע בהמשך הפנייה.');
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({id:'fixture-send'})); vi.stubGlobal('fetch',fetch);
    expect((await sendInboxTemplate('972501234568',template,['דן'])).ok).toBe(true);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({type:'template',template:{name:example.name,language:{code:'he'},components:[{type:'body',parameters:[{type:'text',text:'דן'}]}]}});
  });
  it('does not send with missing parameters', async () => {
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    expect((await sendInboxTemplate('972501234568',supportedInboxTemplate(example)!,[])).ok).toBe(false); expect(fetch).not.toHaveBeenCalled();
  });
});
