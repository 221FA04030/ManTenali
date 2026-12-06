import { createContext, useContext } from 'react';

/** True inside the admin console: shared page pieces (PageHeader) then use the console's look. */
export const AdminShellContext = createContext(false);
export const useInAdminShell = () => useContext(AdminShellContext);
