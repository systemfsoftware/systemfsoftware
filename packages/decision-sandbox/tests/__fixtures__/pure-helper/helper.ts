import { existsSync } from 'fs'

export const addOne = (value: number): number => value + 1

export const fileExists = (path: string): boolean => existsSync(path)
