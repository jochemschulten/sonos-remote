import {describe,expect,it} from 'vitest';
import {isMobileWidth,stationInitials,tintColor} from './logic';
describe('interface helpers',()=>{it('uses the 900 pixel layout breakpoint',()=>{expect(isMobileWidth(899)).toBe(true);expect(isMobileWidth(900)).toBe(false)});it('derives initials from the first two words',()=>{expect(stationInitials('NPO Radio 2')).toBe('NR');expect(stationInitials('  jazz  ')).toBe('J')});it('tints a logo color over the panel background',()=>{expect(tintColor('#ffffff')).toBe('#373737');expect(tintColor('bad')).toBe('#242735')})});
