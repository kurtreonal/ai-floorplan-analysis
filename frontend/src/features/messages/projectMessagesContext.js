import { createContext, useContext } from 'react'

// Shared by the bell, the project buttons and the dialog (T5.1). The default keeps a component
// usable on its own, for example in a test.
export const ProjectMessagesContext = createContext({ total: 0, projects: [], error: '', refresh() {}, open() {} })
export const useProjectMessages = () => useContext(ProjectMessagesContext)
