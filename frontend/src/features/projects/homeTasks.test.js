import { expect, it } from 'vitest'
import { accountTasks, messageTasks, setupTasks, taskCount } from './homeTasks.js'

const chat = (id, more) => ({ kind: 'project', id, title: `House ${id}`, preview: 'Hello ', unread: 1, last_mine: false, last_sender_name: `Person ${id}`, client_name: `Person ${id}`, designer_name: 'Dan', ...more })
const titles = tasks => tasks.map(({ title, name }) => [title, name].filter(Boolean).join(' '))

it('asks for an answer only where someone else wrote last', () => {
  const tasks = messageTasks([chat(1), chat(2, { unread: 0 }), chat(3, { last_mine: true }), chat(4, { kind: 'contact', title: 'My visit', with_name: 'Carla' })])
  expect(titles(tasks)).toEqual(['Answer Person 1 about House 1', 'Answer Person 4: “My visit”'])
  expect(tasks[0]).toMatchObject({ text: '“Hello”', href: '#/app/messages?open=project-1' })
  expect(tasks[1].href).toBe('#/app/messages?open=contact-4')
})

it('only asks to read what the designer wrote in a project', () => {
  expect(titles(messageTasks([chat(1, { last_sender_name: 'Dan' })]))).toEqual(['Read the message from Dan about House 1'])
})

it('makes one task of many messages or many accounts', () => {
  const [messages, ...none] = messageTasks([1, 2, 3, 4, 5].map(id => chat(id)))
  expect(none).toEqual([])
  expect(messages).toMatchObject({ title: 'Read your new messages', text: 'From Person 1, Person 2, Person 3 and 2 more', href: '#/app/messages' })
  const sameSender = messageTasks([1, 2, 3, 4].map(id => chat(id, { last_sender_name: 'Carla' })))
  expect(sameSender[0].text).toBe('From Carla')

  const signup = (id, more) => ({ id, source: 'form', name: `New ${id}`, email: `n${id}@example.com`, status: 'pending', created_at: new Date().toISOString(), ...more })
  expect(titles(accountTasks([signup(1), signup(2, { source: 'google', name: null }), signup(3, { status: 'rejected' })]))).toEqual(['Activate the account of New 1', 'Activate the account of n2@example.com'])
  expect(accountTasks([signup(1), signup(2, { source: 'google' })]).map(task => task.text)).toEqual(['Registered today with email', 'Registered today with Google'])
  expect(titles(accountTasks([1, 2, 3, 4].map(id => signup(id))))).toEqual(['Activate 4 new accounts'])
})

it('lists what VED still needs, and nothing that could not be read', () => {
  const empty = { materials: [{ unit_price: null }], terms: { versions: [] }, accounts: [{ role: 'ADMIN' }, { role: 'DESIGNER', disabled: true }] }
  expect(titles(setupTasks(empty))).toEqual(['Add your material prices', 'Write the process and terms', 'Add your designers'])
  expect(setupTasks({ materials: [{ unit_price: '0.00' }], terms: { versions: [{ version: 1 }] }, accounts: [{ role: 'DESIGNER' }] })).toEqual([])
  expect(setupTasks({ materials: null, terms: null, accounts: null })).toEqual([])
})

it('counts in plain words', () => {
  expect([taskCount([1]), taskCount([1, 2])]).toEqual(['1 thing needs you', '2 things need you'])
})
