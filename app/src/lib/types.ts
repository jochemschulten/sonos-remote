export type Speaker={ip:string;name:string;room:string;modelName:string;uuid?:string};
export type Station={id:string;name:string;url:string;country:string;countrycode:string;tags:string;favicon?:string;codec?:string;bitrate?:number};
export type ZoneMember={uuid:string;ip:string;room:string}; export type ZoneGroup={coordinatorUuid:string;coordinatorIp:string;room:string;members:ZoneMember[]};
export type NowPlaying={state:string;title?:string;artist?:string;album?:string;streamContent?:string;stationName?:string;uri?:string};
export type Recurrence='ONCE'|'DAILY'|'WEEKDAYS'|'WEEKENDS'|string;
export type CreateAlarmInput={startTime:string;duration:string;recurrence:Recurrence;enabled:boolean;roomUUID:string;streamUrl:string;stationName:string;volume:number;includeLinkedZones?:boolean};
export type Alarm={id:string;startTime:string;duration:string;recurrence:string;enabled:boolean;roomUUID:string;programURI:string;programMetaData:string;playMode:string;volume:number;includeLinkedZones:boolean};
export type ScheduleBlock={id:string;start:string;stationUrl:string|null;stationName:string;volume:number}; export type Schedule={enabled:boolean;blocks:ScheduleBlock[];links?:Record<string,string>};
