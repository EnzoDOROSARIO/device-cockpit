globalThis.fetch = input => Promise.reject(new Error(`A test reached the network (${String(input)}). Tests never call the network.`))
